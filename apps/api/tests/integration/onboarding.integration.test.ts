import { randomUUID } from 'node:crypto';
import express from 'express';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { errorHandler } from '../../src/middlewares/index.js';
import { AppError } from '../../src/common/index.js';
import { createUsersModule } from '../../src/modules/users/index.js';
import { UserEntity } from '../../src/modules/users/infrastructure/index.js';
import { createDictionariesModule } from '../../src/modules/dictionaries/index.js';
import { CityEntity, InterestEntity } from '../../src/modules/dictionaries/infrastructure/index.js';
import { createOnboardingModule } from '../../src/modules/onboarding/index.js';
import { OnboardingStateEntity } from '../../src/modules/onboarding/infrastructure/index.js';
import { createMockAuthUser } from '../fixtures/users.fixture.js';
import { clearAllTables, createTestDataSource } from './helpers/test-db.js';

function gate() {
  let release!: () => void;
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { promise, release };
}

describe('onboarding with PostgreSQL', () => {
  const db = createTestDataSource();
  let users: ReturnType<typeof createUsersModule>;
  let user: UserEntity;
  let city: CityEntity;
  let interests: InterestEntity[];
  let api: ReturnType<typeof request>;
  const picture = 'https://media.example.com/profile.webp';
  const audit = { log: vi.fn().mockResolvedValue(undefined) };
  const images = { assertOwnedUrl: vi.fn() };
  const states = () => db.getRepository(OnboardingStateEntity);
  const state = () => states().findOneByOrFail({ userId: user.id });
  const post = (path: string, body: object = {}) => api.post(`/onboarding/${path}`).send(body);

  beforeAll(async () => {
    await db.initialize();
  });
  afterAll(async () => {
    if (db.isInitialized) await db.destroy();
  });
  beforeEach(async () => {
    await clearAllTables(db);
    audit.log.mockReset().mockResolvedValue(undefined);
    images.assertOwnedUrl.mockReset();
    users = createUsersModule({ dataSource: db });
    user = await db.getRepository(UserEntity).save({
      email: 'onboarding-review@example.com',
      name: 'Initial',
      emailVerified: true
    });
    city = await db.getRepository(CityEntity).save({
      country_code: 'UA',
      name: 'Test City',
      slug: `test-${randomUUID()}`,
      latitude: 0,
      longitude: 0
    });
    interests = await db
      .getRepository(InterestEntity)
      .save(Array.from({ length: 3 }, () => ({ name: `Onboarding ${randomUUID()}` })));
    const dictionaries = createDictionariesModule({ dataSource: db });
    const app = express();
    app.use(express.json());
    app.use(
      '/onboarding',
      createOnboardingModule({
        textModeration: { assertAllowed: async () => {} },
        dataSource: db,
        onboardingUsers: users.onboarding,
        cities: dictionaries.cities,
        interests: dictionaries.interests,
        audit,
        images,
        requireAuth: (req, _res, next) => {
          // Preserve an old auth snapshot to exercise transactional completion/status checks.
          req.user = createMockAuthUser({ id: user.id });
          next();
        }
      }).router
    );
    app.use(errorHandler);
    api = request(app);
  });
  afterEach(async () => {
    await clearAllTables(db);
    await db.getRepository(InterestEntity).delete(interests.map((interest) => interest.id));
    await db.getRepository(CityEntity).delete(city.id);
  });

  async function throughProfile() {
    await post('date-of-birth', { birthDate: '1995-06-15' }).expect(200);
    await post('profile', { name: 'Example', mainPhotoUrl: picture }).expect(200);
  }
  async function throughCity() {
    await throughProfile();
    await post('city', { cityId: city.id }).expect(200);
  }

  it('initializes state concurrently once and serializes immutable birth date writes', async () => {
    const initial = await Promise.all([api.get('/onboarding/state'), api.get('/onboarding/state')]);
    expect(initial.map((response) => response.status)).toEqual([200, 200]);
    expect(initial[0].body.data.id).toBe(initial[1].body.data.id);
    expect(await states().countBy({ userId: user.id })).toBe(1);
    const attempts = await Promise.all([
      post('date-of-birth', { birthDate: '1995-06-15' }),
      post('date-of-birth', { birthDate: '1996-07-16' })
    ]);
    expect(attempts.map((response) => response.status).sort()).toEqual([200, 409]);
    const current = await state();
    const account = await db.getRepository(UserEntity).findOneByOrFail({ id: user.id });
    expect(current.dateOfBirth).toEqual(account.birthDate);
    expect(current.completedSteps).toEqual(['DATE_OF_BIRTH']);
  });

  it('preserves progress on earlier-step edits, clears optional fields and completes exactly once', async () => {
    await post('city', { cityId: city.id }).expect(409);
    await throughCity();
    const interestIds = interests.map((interest) => interest.id);
    await post('interests', { interestIds: [...interestIds, interestIds[0]] }).expect(200);
    expect((await state()).interestIds).toEqual(interestIds);
    await post('optional', {
      bio: 'Bio',
      languages: ['uk'],
      socialLinks: { site: 'https://example.com' }
    }).expect(200);
    const cleared = await post('optional', {
      bio: '  ',
      languages: null,
      socialLinks: null
    }).expect(200);
    expect(cleared.body.data).toMatchObject({ bio: null, languages: null, socialLinks: null });
    const edited = await post('profile', { name: 'Renamed', mainPhotoUrl: picture }).expect(200);
    expect(edited.body.data.currentStep).toBe('COMPLETED');
    expect(edited.body.data.completedAt).toBeNull();
    const completed = await Promise.all([post('complete'), post('complete')]);
    expect(completed.map((response) => response.status).sort()).toEqual([200, 409]);
    expect(
      (await db.getRepository(UserEntity).findOneByOrFail({ id: user.id })).onboardingCompleted
    ).toBe(true);
    expect((await state()).completedAt).not.toBeNull();
    await post('profile', { name: 'Too late', mainPhotoUrl: picture }).expect(409);
    await api.get('/onboarding/state').expect(200);
  });

  it('rolls back account and state changes when audit persistence fails', async () => {
    audit.log.mockRejectedValueOnce(new Error('Audit unavailable'));
    await post('date-of-birth', { birthDate: '1995-06-15' }).expect(500);
    expect(
      (await db.getRepository(UserEntity).findOneByOrFail({ id: user.id })).birthDate
    ).toBeNull();
    expect(await states().countBy({ userId: user.id })).toBe(0);
  });

  it('rejects unsafe text before persistence and rejects a foreign photo without changing the profile', async () => {
    await post('date-of-birth', { birthDate: '1995-06-15' }).expect(200);
    await post('profile', { name: 'Bad\0name', mainPhotoUrl: picture }).expect(400);
    expect((await db.getRepository(UserEntity).findOneByOrFail({ id: user.id })).name).toBe(
      'Initial'
    );
    images.assertOwnedUrl.mockImplementationOnce(() => {
      throw new AppError('Foreign photo', 422);
    });
    await post('profile', { name: 'Valid', mainPhotoUrl: picture }).expect(422);
    expect((await state()).completedSteps).toEqual(['DATE_OF_BIRTH']);
    expect((await db.getRepository(UserEntity).findOneByOrFail({ id: user.id })).name).toBe(
      'Initial'
    );
  });

  it('checks the current account status and email verification when completing', async () => {
    await throughCity();
    await post('interests', { interestIds: interests.map((interest) => interest.id) }).expect(200);
    await db.getRepository(UserEntity).update(user.id, { emailVerified: false });
    await post('complete').expect(403);
    expect((await state()).completedAt).toBeNull();
    await db
      .getRepository(UserEntity)
      .update(user.id, { emailVerified: true, status: 'BLOCKED_PERMANENT' });
    await post('complete').expect(403);
    await db.getRepository(UserEntity).update(user.id, { status: 'ACTIVE' });
    await post('complete').expect(200);
  });

  for (const choice of ['city', 'interests'] as const) {
    it(`rechecks ${choice} after waiting for the account lock`, async () => {
      if (choice === 'city') await throughProfile();
      else await throughCity();
      const entered = gate();
      const resume = gate();
      const original = users.onboarding.lockActiveAccount.bind(users.onboarding);
      vi.spyOn(users.onboarding, 'lockActiveAccount').mockImplementation(async (...args) => {
        entered.release();
        await resume.promise;
        return original(...args);
      });
      const running = post(
        choice,
        choice === 'city'
          ? { cityId: city.id }
          : {
              interestIds: interests.map((interest) => interest.id)
            }
      ).then((response) => response);
      try {
        await entered.promise;
        if (choice === 'city')
          await db.getRepository(CityEntity).update(city.id, { is_active: false });
        else await db.getRepository(InterestEntity).update(interests[0].id, { is_active: false });
      } finally {
        resume.release();
      }
      expect((await running).status).toBe(422);
      expect((await state()).completedSteps).not.toContain(
        choice === 'city' ? 'CITY' : 'INTERESTS'
      );
    });

    it(`holds a shared lock on the selected ${choice} until the step commits`, async () => {
      if (choice === 'city') await throughProfile();
      else await throughCity();
      const entered = gate();
      const resume = gate();
      audit.log.mockImplementationOnce(async () => {
        entered.release();
        await resume.promise;
      });
      const running = post(
        choice,
        choice === 'city'
          ? { cityId: city.id }
          : {
              interestIds: interests.map((interest) => interest.id)
            }
      ).then((response) => response);
      const runner = db.createQueryRunner();
      await runner.connect();
      await runner.startTransaction();
      try {
        await entered.promise;
        const table = choice === 'city' ? 'cities' : 'interests';
        const id = choice === 'city' ? city.id : interests[0].id;
        await expect(
          runner.query(`SELECT id FROM ${table} WHERE id = $1 FOR UPDATE NOWAIT`, [id])
        ).rejects.toMatchObject({ driverError: { code: '55P03' } });
      } finally {
        await runner.rollbackTransaction();
        await runner.release();
        resume.release();
        await running;
      }
      expect((await running).status).toBe(200);
    });
  }
});
