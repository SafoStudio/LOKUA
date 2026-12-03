import { randomUUID } from 'node:crypto';
import request from 'supertest';
import express from 'express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { errorHandler } from '../../src/middlewares/index.js';
import { createDictionariesModule } from '../../src/modules/dictionaries/index.js';
import {
  CityEntity,
  CityRepositoryAdapter
} from '../../src/modules/dictionaries/infrastructure/index.js';
import { createTestDataSource } from './helpers/test-db.js';

describe('dictionaries with PostgreSQL', () => {
  const dataSource = createTestDataSource();
  const prefix = `dictionary-${randomUUID()}`;
  const label = () => `${prefix}-${randomUUID()}`;
  let api: ReturnType<typeof request>;
  let dictionaries: ReturnType<typeof createDictionariesModule>;

  beforeAll(async () => {
    await dataSource.initialize();
    dictionaries = createDictionariesModule({ dataSource });
    const app = express();
    app.use(express.json());
    // Access checks are exercised separately by dictionaries.api.test.ts.
    app.use(
      '/admin',
      dictionaries.createAdminRouter(
        (_req, _res, next) => next(),
        (_req, _res, next) => next()
      )
    );
    app.use('/dictionaries', dictionaries.router);
    app.use(errorHandler);
    api = request(app);
  });

  afterAll(async () => {
    if (!dataSource.isInitialized) return;
    try {
      for (const table of ['categories', 'interests']) {
        await dataSource.query(`DELETE FROM ${table} WHERE feed_key LIKE $1`, [`${prefix}%`]);
      }
    } finally {
      await dataSource.destroy();
    }
  });

  for (const dictionary of ['categories', 'interests'] as const) {
    const body = (name: string) =>
      dictionary === 'categories' ? { name, slug: label() } : { name };
    const create = (name: string) => api.post(`/admin/${dictionary}`).send(body(name));
    const patch = (id: string, input: object) =>
      api.patch(`/admin/${dictionary}/${id}`).send(input);

    it(`enforces ${dictionary} identity under concurrent creation and after renaming`, async () => {
      const name = label();
      const [first, second] = await Promise.all([create(name), create(name.toUpperCase())]);
      expect([first.status, second.status].sort()).toEqual([201, 409]);
      const created = first.status === 201 ? first.body.data : second.body.data;
      const renamed = label();
      await patch(created.id, { name: renamed }).expect(200);
      await create(name).expect(409);
      await create(` ${renamed.toUpperCase()} `).expect(409);
      const [row] = await dataSource.query<{ feed_key: string }[]>(
        `SELECT feed_key FROM ${dictionary} WHERE id = $1`,
        [created.id]
      );
      expect(row.feed_key).toBe(name.toLowerCase());
    });

    it(`maps ${dictionary} rename conflicts and missing records to HTTP errors`, async () => {
      const first = (await create(label()).expect(201)).body.data;
      const second = (await create(label()).expect(201)).body.data;
      await patch(second.id, { name: first.name.toUpperCase() }).expect(409);
      await patch(randomUUID(), { isActive: false }).expect(404);
      const records = (await api.get(`/admin/${dictionary}`).expect(200)).body.data;
      expect(records).toContainEqual(second);
    });

    it(`preserves ${dictionary} fields while deactivating and reactivating records`, async () => {
      const original = (await create(label()).expect(201)).body.data;
      expect(original.isActive).toBe(true);
      if (dictionary === 'categories') {
        expect(original).toMatchObject({ icon: null, orderNum: 0 });
      }
      const changed = await patch(original.id, { isActive: false }).expect(200);
      expect(changed.body.data).toEqual({ ...original, isActive: false });
      expect(
        (await api.get(`/dictionaries/${dictionary}`).expect(200)).body.data
      ).not.toContainEqual(expect.objectContaining({ id: original.id }));
      expect((await api.get(`/admin/${dictionary}`).expect(200)).body.data).toContainEqual(
        changed.body.data
      );
      expect((await patch(original.id, { isActive: true }).expect(200)).body.data).toEqual(
        original
      );
      expect((await api.get(`/dictionaries/${dictionary}`).expect(200)).body.data).toContainEqual(
        original
      );
    });
  }

  it('returns full category rows after single-field patches and clears nullable fields', async () => {
    const name = label();
    const original = (
      await api
        .post('/admin/categories')
        .send({ name, slug: name, icon: 'dice', orderNum: 10 })
        .expect(201)
    ).body.data;
    const patch = (input: object) => api.patch(`/admin/categories/${original.id}`).send(input);
    const changed = { ...original, icon: null, orderNum: 0, isActive: false };
    expect(
      (await patch({ icon: null, orderNum: 0, isActive: false }).expect(200)).body.data
    ).toEqual(changed);
    expect((await patch({ name: `${name}-renamed` }).expect(200)).body.data).toEqual({
      ...changed,
      name: `${name}-renamed`
    });
    await api.post('/admin/categories').send({ name: label(), slug: name }).expect(409);
    await expect(dictionaries.categories.findBySlug(name)).resolves.toMatchObject({
      id: original.id,
      icon: null,
      orderNum: 0,
      isActive: false
    });
  });

  it('orders categories by display order and then name', async () => {
    const root = label();
    const records = [];
    for (const [suffix, orderNum] of [
      ['c', 1],
      ['b', 0],
      ['a', 0]
    ] as const) {
      records.push(
        (
          await api
            .post('/admin/categories')
            .send({ name: `${root}-${suffix}`, slug: `${root}-${suffix}`, orderNum })
            .expect(201)
        ).body.data
      );
    }
    for (const path of ['/dictionaries/categories', '/admin/categories']) {
      const rows = (await api.get(path).expect(200)).body.data as { id: string }[];
      const ids = new Set(records.map((record) => record.id));
      expect(rows.filter((row) => ids.has(row.id)).map((row) => row.id)).toEqual([
        records[2].id,
        records[1].id,
        records[0].id
      ]);
    }
  });

  it('orders interests by name and only resolves active requested IDs', async () => {
    const root = label();
    const later = (
      await api
        .post('/admin/interests')
        .send({ name: `${root}-b` })
        .expect(201)
    ).body.data;
    const earlier = (
      await api
        .post('/admin/interests')
        .send({ name: `${root}-a` })
        .expect(201)
    ).body.data;
    for (const path of ['/dictionaries/interests', '/admin/interests']) {
      const rows = (await api.get(path).expect(200)).body.data as { id: string }[];
      expect(
        rows.filter((row) => [later.id, earlier.id].includes(row.id)).map((row) => row.id)
      ).toEqual([earlier.id, later.id]);
    }
    await api.patch(`/admin/interests/${later.id}`).send({ isActive: false }).expect(200);
    await expect(dictionaries.interests.findActiveByIds([])).resolves.toEqual([]);
    await expect(
      dictionaries.interests.findActiveByIds([earlier.id, earlier.id, later.id, randomUUID()])
    ).resolves.toEqual([earlier]);
    await expect(dictionaries.interests.findById(later.id)).resolves.toEqual({
      ...later,
      isActive: false
    });
  });
  it('resolves city slugs within their country', async () => {
    await dataSource.transaction(async (manager) => {
      await manager.query("INSERT INTO countries (code, name) VALUES ('XZ', 'Test Country')");
      const cities = manager.getRepository(CityEntity);
      const other = await cities.save(
        cities.create({
          country_code: 'XZ',
          slug: 'kyiv',
          name: 'Other Kyiv',
          latitude: 0,
          longitude: 0
        })
      );
      const provider = new CityRepositoryAdapter(cities);
      await expect(provider.findBySlug('kyiv', 'UA')).resolves.toMatchObject({
        countryCode: 'UA',
        slug: 'kyiv'
      });
      await expect(provider.findBySlug('kyiv', 'XZ')).resolves.toMatchObject({ id: other.id });
      await cities.delete(other.id);
      await manager.query("DELETE FROM countries WHERE code = 'XZ'");
    });
  });
});
