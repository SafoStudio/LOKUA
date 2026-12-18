import { randomUUID } from 'node:crypto';
import express from 'express';
import type { RequestHandler } from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { AppError } from '../../src/common/index.js';
import { errorHandler } from '../../src/middlewares/index.js';
import { createRequireRole } from '../../src/modules/auth/presentation/http/require-role.middleware.js';
import type { Category, Interest } from '../../src/modules/dictionaries/index.js';
import type {
  AdminDictionary,
  CategoryInput,
  InterestInput
} from '../../src/modules/dictionaries/application/admin-dictionary.js';
import {
  createAdminDictionariesRouter,
  createPublicDictionariesRouter
} from '../../src/modules/dictionaries/presentation/http/dictionaries.routes.js';
import { createMockAuthUser } from '../fixtures/users.fixture.js';

const category: Category = {
  id: randomUUID(),
  name: 'Games',
  slug: 'games',
  icon: null,
  orderNum: 0,
  isActive: true
};
const interest: Interest = { id: randomUUID(), name: 'Games', isActive: true };

function mockDictionary<Item, Input>(item: Item) {
  return {
    list: vi.fn<AdminDictionary<Item, Input>['list']>().mockResolvedValue([item]),
    create: vi.fn<AdminDictionary<Item, Input>['create']>().mockImplementation(async () => item),
    update: vi.fn<AdminDictionary<Item, Input>['update']>().mockImplementation(async () => item)
  };
}

function createTestApi() {
  const categories = mockDictionary<Category, CategoryInput>(category);
  const interests = mockDictionary<Interest, InterestInput>(interest);
  const requireAuth: RequestHandler = (req, _res, next) => {
    const role = req.get('X-Test-Role');
    if (!role) return next(new AppError('Authentication required', 401));
    req.user = createMockAuthUser({ role: role === 'ADMIN' ? 'ADMIN' : 'USER' });
    next();
  };
  const app = express();
  app.use(express.json());
  app.use(
    '/admin',
    createAdminDictionariesRouter(
      categories,
      interests,
      requireAuth,
      createRequireRole().requireRole('ADMIN')
    )
  );
  const publicCategories = { listActive: vi.fn().mockResolvedValue([category]) };
  const publicInterests = { listActive: vi.fn().mockResolvedValue([interest]) };
  app.use(
    '/dictionaries',
    createPublicDictionariesRouter(
      {
        ...publicCategories,
        findById: vi.fn(),
        findBySlug: vi.fn()
      },
      { ...publicInterests, findById: vi.fn(), findActiveByIds: vi.fn() },
      { listActive: vi.fn().mockResolvedValue([]) }
    )
  );
  app.use(errorHandler);
  return { api: request(app), categories, interests };
}

describe('dictionary HTTP API', () => {
  it('exposes the city directory to anonymous map visitors', async () => {
    const { api } = createTestApi();
    await api.get('/dictionaries/cities').expect(200, { data: [] });
  });
  for (const dictionary of ['categories', 'interests'] as const) {
    for (const method of ['get', 'post', 'patch'] as const) {
      it(`protects standalone ${method.toUpperCase()} /admin/${dictionary}`, async () => {
        const { api, categories, interests } = createTestApi();
        const path = `/admin/${dictionary}${method === 'patch' ? `/${randomUUID()}` : ''}`;
        const anonymous = await api[method](path).send({}).expect(401);
        const forbidden = await api[method](path).set('X-Test-Role', 'USER').send({}).expect(403);
        expect(anonymous.headers['cache-control']).toBe('private, no-store');
        expect(forbidden.headers['cache-control']).toBe('private, no-store');
        for (const store of [categories, interests]) {
          expect(store.list).not.toHaveBeenCalled();
          expect(store.create).not.toHaveBeenCalled();
          expect(store.update).not.toHaveBeenCalled();
        }
      });
    }

    it(`lists public and administrative ${dictionary}`, async () => {
      const { api } = createTestApi();
      const expected = dictionary === 'categories' ? category : interest;
      expect((await api.get(`/dictionaries/${dictionary}`).expect(200)).body.data).toEqual([
        expected
      ]);
      const response = await api
        .get(`/admin/${dictionary}`)
        .set('X-Test-Role', 'ADMIN')
        .expect(200);
      expect(response.body.data).toEqual([expected]);
      expect(response.headers['cache-control']).toBe('private, no-store');
    });

    it.each([
      {},
      { name: '  ' },
      { name: 'x'.repeat(101) },
      { name: 'bad\0name' },
      { name: null },
      { name: 'Valid', extra: true },
      { name: 'Valid', isActive: 'false' }
    ])(`rejects invalid ${dictionary} create body %j`, async (body) => {
      const { api, categories, interests } = createTestApi();
      await api
        .post(`/admin/${dictionary}`)
        .set('X-Test-Role', 'ADMIN')
        .send({ ...(dictionary === 'categories' ? { slug: 'games' } : {}), ...body })
        .expect(400);
      expect(categories.create).not.toHaveBeenCalled();
      expect(interests.create).not.toHaveBeenCalled();
    });

    it.each([{}, { extra: true }, { name: ' ' }, { name: null }, { isActive: 0 }])(
      `rejects invalid ${dictionary} patch body %j`,
      async (body) => {
        const { api, categories, interests } = createTestApi();
        await api
          .patch(`/admin/${dictionary}/${randomUUID()}`)
          .set('X-Test-Role', 'ADMIN')
          .send(body)
          .expect(400);
        expect(categories.update).not.toHaveBeenCalled();
        expect(interests.update).not.toHaveBeenCalled();
      }
    );

    it(`rejects an invalid ${dictionary} ID`, async () => {
      const { api } = createTestApi();
      await api
        .patch(`/admin/${dictionary}/invalid`)
        .set('X-Test-Role', 'ADMIN')
        .send({ isActive: false })
        .expect(400);
    });

    it(`passes a partial ${dictionary} update without adding defaults`, async () => {
      const { api, categories, interests } = createTestApi();
      const id = randomUUID();
      await api
        .patch(`/admin/${dictionary}/${id}`)
        .set('X-Test-Role', 'ADMIN')
        .send({ isActive: false })
        .expect(200);
      expect((dictionary === 'categories' ? categories : interests).update).toHaveBeenCalledWith(
        id,
        { isActive: false }
      );
    });
  }

  it('normalizes category names and slugs and preserves explicit zero, false and null', async () => {
    const { api, categories } = createTestApi();
    await api
      .post('/admin/categories')
      .set('X-Test-Role', 'ADMIN')
      .send({ name: ' Games ', slug: ' BOARD-GAMES ', orderNum: 0, isActive: false, icon: null })
      .expect(201);
    expect(categories.create).toHaveBeenCalledWith({
      name: 'Games',
      slug: 'board-games',
      orderNum: 0,
      isActive: false,
      icon: null
    });
    await api
      .patch(`/admin/categories/${category.id}`)
      .set('X-Test-Role', 'ADMIN')
      .send({ slug: ' NEW-SLUG ', orderNum: 0, icon: null })
      .expect(200);
    expect(categories.update).toHaveBeenCalledWith(category.id, {
      slug: 'new-slug',
      orderNum: 0,
      icon: null
    });
  });

  it('trims interest names without injecting optional fields', async () => {
    const { api, interests } = createTestApi();
    await api
      .post('/admin/interests')
      .set('X-Test-Role', 'ADMIN')
      .send({ name: ' Games ' })
      .expect(201);
    expect(interests.create).toHaveBeenCalledWith({ name: 'Games' });
  });

  it.each([
    { slug: '' },
    { slug: 'two words' },
    { slug: '-start' },
    { slug: 'end-' },
    { slug: 'double--dash' },
    { slug: 'x'.repeat(101) },
    { orderNum: -1 },
    { orderNum: 0.5 },
    { orderNum: 2_147_483_648 },
    { icon: '' },
    { icon: 'bad\0icon' }
  ])('rejects invalid category fields %j on create and patch', async (fields) => {
    const { api, categories } = createTestApi();
    await api
      .post('/admin/categories')
      .set('X-Test-Role', 'ADMIN')
      .send({ name: 'Games', slug: 'games', ...fields })
      .expect(400);
    await api
      .patch(`/admin/categories/${category.id}`)
      .set('X-Test-Role', 'ADMIN')
      .send(fields)
      .expect(400);
    expect(categories.create).not.toHaveBeenCalled();
    expect(categories.update).not.toHaveBeenCalled();
  });
});
