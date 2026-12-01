import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestDataSource, clearAllTables } from './helpers/test-db.js';
import { UserEntity } from '../../src/modules/users/infrastructure/persistence/entities/user.entity.js';
import { UserProfileProviderAdapter } from '../../src/modules/users/infrastructure/persistence/adapters/user-profile.provider.adapter.js';
import { eventPerson } from '../../src/modules/events/application/event-person.js';
import { createSharedAuthRateLimit } from '../../src/modules/auth/infrastructure/persistence/adapters/auth-rate-limit.js';
import { createImageMediaRouter } from '../../src/modules/storage/presentation/http/image-media.routes.js';
import { ImageMediaService } from '../../src/modules/storage/application/image-media.service.js';
import { createApp } from '../../src/app.js';
import express from 'express';
import request from 'supertest';
import type { AuthUser } from '../../src/modules/users/index.js';

describe('profile batch and shared upload admission', () => {
  const db = createTestDataSource();
  beforeAll(async () => {
    await db.initialize();
  });
  afterAll(async () => {
    await db.destroy();
  });
  beforeEach(async () => {
    await clearAllTables(db);
  });

  it('reads profiles with one query, preserves projection and handles empty, duplicate, blocked, deleted and missing IDs', async () => {
    const repo = db.getRepository(UserEntity);
    const users = await repo.save(
      repo.create([
        { email: 'active@example.com', name: 'Active', emailVerified: true },
        { email: 'deleted@example.com', name: 'Deleted account', status: 'DELETED' as const },
        { email: 'blocked@example.com', name: 'Blocked', status: 'BLOCKED_PERMANENT' as const },
        { email: 'pending@example.com', name: 'Pending', status: 'PENDING_DELETION' as const }
      ])
    );
    const profiles = new UserProfileProviderAdapter(repo);
    const missing = randomUUID();
    const ids = [users[2].id, missing, users[0].id, users[1].id, users[3].id, users[2].id];
    const expected = await Promise.all(ids.map((id) => profiles.findByUserId(id)));
    const query = vi.spyOn(repo.manager, 'query');
    try {
      const batch = await profiles.findByUserIds(ids);
      expect(query).toHaveBeenCalledOnce();
      expect(ids.map((id) => batch.get(id) ?? null)).toEqual(expected);
      expect(eventPerson(users[1].id, batch.get(users[1].id)!)).toEqual({
        id: null,
        name: 'Deleted account',
        avatarUrl: null
      });
      expect(eventPerson(users[3].id, batch.get(users[3].id)!)).toEqual({
        id: null,
        name: null,
        avatarUrl: null
      });
      expect(eventPerson(users[0].id, batch.get(users[0].id)!)).not.toHaveProperty('email');
      query.mockClear();
      expect(await profiles.findByUserIds([])).toEqual(new Map());
      expect(query).not.toHaveBeenCalled();
    } finally {
      query.mockRestore();
    }
  });

  it('shares user upload windows between routers and rejects before body parsing/decoding', async () => {
    const id = randomUUID();
    const decode = vi.fn(async () => Buffer.from('webp'));
    const images = new ImageMediaService(
      {
        upload: vi.fn(),
        delete: vi.fn(),
        getSignedUploadUrl: vi.fn(),
        getSignedDownloadUrl: vi.fn()
      },
      decode,
      'http://localhost',
      'x'.repeat(32),
      async () => false
    );
    const make = () =>
      createApp({
        authRouter: express.Router(),
        eventsRouter: express.Router(),
        imageMediaRouter: createImageMediaRouter(
          (req, _res, next) => {
            req.user = { id, onboardingCompleted: false } as AuthUser;
            next();
          },
          images,
          1024,
          createSharedAuthRateLimit(db)
        )
      });
    const first = make();
    const second = make();
    for (let i = 0; i < 10; i++)
      await request(i % 2 ? first : second)
        .post('/api/v1/media/images?scope=EVENT')
        .set('Content-Type', 'image/png')
        .send('fixture')
        .expect(201);
    await request(second)
      .post('/api/v1/media/images?scope=EVENT')
      .set('Content-Type', 'application/json')
      .send('{malformed')
      .expect(429);
    expect(decode).toHaveBeenCalledTimes(10);
    const [window] = await db.query(
      "SELECT count FROM auth_rate_limits WHERE key LIKE 'image-upload:%'"
    );
    expect(window.count).toBe(11);
  });

  it('preserves caller UUID keys and finds the same profile for mixed UUID casing', async () => {
    const repo = db.getRepository(UserEntity);
    const user = await repo.save({ email: 'uuid-case@example.com', name: 'Owner' });
    const profiles = new UserProfileProviderAdapter(repo);
    const upper = user.id.toUpperCase();
    const lower = await profiles.findByUserId(user.id);
    expect(lower).not.toBeNull();
    expect(await profiles.findByUserId(upper)).toEqual(lower);
    const batch = await profiles.findByUserIds([upper, user.id]);
    expect(batch.get(upper)).toEqual(lower);
    expect(batch.get(user.id)).toEqual(lower);
  });
});
